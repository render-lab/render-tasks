// Input guards shared by the workos.* task impls. Validation lives in the impls
// (before the port is called), never in the fetch port: the port is a thin HTTP
// mapping, and a rejected input must fail the durable task deterministically
// without spending a network attempt.

import type {
  ListEventsInput,
  PageInput,
  UpdateOrganizationInput,
} from "./types.js";

/**
 * Bound a cursor-page request: `limit` must be an integer 1–100, and `before`
 * and `after` are mutually exclusive (WorkOS pages one direction at a time).
 */
export function validatePageInput(input: PageInput): void {
  if (input.before !== undefined && input.after !== undefined) {
    throw new Error("Provide either `before` or `after`, not both.");
  }
  if (input.limit !== undefined) {
    if (
      !Number.isInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > 100
    ) {
      throw new Error("`limit` must be an integer from 1 through 100.");
    }
  }
}

/**
 * Bound a list-events request. Beyond the shared page rules, `after` (resume
 * from a cursor) and `rangeStart` (seek by time) are mutually exclusive — mixing
 * them is ambiguous, so reject it before reconciliation begins.
 */
export function validateListEventsInput(input: ListEventsInput): void {
  validatePageInput(input);
  if (input.after !== undefined && input.rangeStart !== undefined) {
    throw new Error("Provide either `after` or `rangeStart`, not both.");
  }
}

/** An organization patch must carry at least one mutable field. */
export function validateUpdateOrganizationInput(
  input: UpdateOrganizationInput,
): void {
  if (
    input.name === undefined &&
    input.externalId === undefined &&
    input.domains === undefined
  ) {
    throw new Error(
      "updateOrganization requires at least one field to change.",
    );
  }
}
