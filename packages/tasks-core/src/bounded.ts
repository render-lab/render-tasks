// Bounded task artifact outputs (ADR-0020).
//
// Task results cross a workflow boundary with a hard 4 MB argument/result limit.
// These helpers keep text, binary, and collection outputs under explicit byte
// budgets so a task can never return an unbounded payload. Text truncates on a
// UTF-8 code-point boundary and reports the original size; binary is
// all-or-nothing because a partial screenshot or download is misleading.

// Absolute ceilings a caller-supplied limit is validated against. Individual
// tasks pick smaller defaults; these are the hard upper bounds.
export const MAX_TEXT_BYTES = 1_048_576;
export const MAX_BINARY_BYTES = 2_097_152;

export interface BoundedText {
  text: string;
  byteCount: number;
  returnedBytes: number;
  maxBytes: number;
  truncated: boolean;
}

export interface BoundedBinary {
  base64: string;
  contentType: string;
  byteCount: number;
  maxBytes: number;
  truncated: false;
}

export interface BoundedCollection {
  returned: number;
  available: number | null;
  limit: number;
  truncated: boolean;
}

// Validate a caller-supplied byte limit against an absolute ceiling. Returns the
// limit so callers can inline it. Rejects zero, negatives, non-integers, and
// anything above the ceiling.
export function validateByteLimit(maxBytes: number, ceiling: number): number {
  if (!Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > ceiling) {
    throw new Error(
      `maxBytes must be an integer between 1 and ${ceiling}, received ${maxBytes}. ` +
        `Lower the query scope or request fewer records.`,
    );
  }
  return maxBytes;
}

// Assert a byte array fits within a limit. Used for all-or-nothing binary output
// and file reads, where returning a truncated payload would corrupt it.
export function assertByteLimit(
  name: string,
  value: Uint8Array,
  maxBytes: number,
): void {
  if (value.byteLength > maxBytes) {
    throw new Error(
      `${name} is ${value.byteLength} bytes, above the maxBytes limit of ${maxBytes}. ` +
        `Narrow the request or write it to an external destination and return a reference.`,
    );
  }
}

// Truncate text to fit within maxBytes on a UTF-8 code-point boundary, reporting
// the original byte count and whether truncation happened.
export function boundedText(value: string, maxBytes: number): BoundedText {
  validateByteLimit(maxBytes, MAX_TEXT_BYTES);
  const byteCount = Buffer.byteLength(value);
  let text = value;
  while (Buffer.byteLength(text) > maxBytes) {
    text = Array.from(text).slice(0, -1).join("");
  }
  return {
    text,
    byteCount,
    returnedBytes: Buffer.byteLength(text),
    maxBytes,
    truncated: byteCount > maxBytes,
  };
}

// Encode binary content as base64, rejecting anything above maxBytes. Binary is
// never partially returned.
export function boundedBinary(
  value: Uint8Array,
  contentType: string,
  maxBytes: number,
): BoundedBinary {
  validateByteLimit(maxBytes, MAX_BINARY_BYTES);
  assertByteLimit("Binary output", value, maxBytes);
  return {
    base64: Buffer.from(value).toString("base64"),
    contentType,
    byteCount: value.byteLength,
    maxBytes,
    truncated: false,
  };
}
