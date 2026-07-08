// JSON-serializable DTOs for the hubspot.* tasks. Never return raw
// @hubspot/api-client objects across a task boundary.

export interface UpsertContactInput {
  /** Contact email — the natural key used to find-or-create the contact. */
  email: string;
  /** Additional CRM contact properties (firstname, lastname, company, …). */
  properties?: { [k: string]: string };
}

export interface UpsertContactResult {
  contactId: string;
  /** true when a new contact was created, false when an existing one was updated. */
  created: boolean;
}

export interface LogActivityInput {
  contactId: string;
  /** Free-text note body to attach to the contact as a NOTE engagement. */
  note: string;
}

export interface LogActivityResult {
  contactId: string;
  /** Id of the created NOTE engagement. */
  engagementId: string;
}

export interface CreateDealInput {
  name: string;
  amount?: number;
  /** Deal stage id (e.g. "qualifiedtobuy"). */
  stage?: string;
  /** When set, the new deal is associated to this contact. */
  contactId?: string;
}

export interface CreateDealResult {
  dealId: string;
  url?: string;
}
