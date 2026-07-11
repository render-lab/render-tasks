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

/**
 * A JSON-serializable HubSpot CRM object (contact or deal). Dates are ISO
 * strings; `properties` is the plain property bag returned by the API. Never a
 * raw `@hubspot/api-client` object.
 */
export interface CrmObjectDTO {
  id: string;
  properties: { [k: string]: string | null };
  /** ISO-8601 creation timestamp, when the API returns one. */
  createdAt?: string;
  /** ISO-8601 last-updated timestamp, when the API returns one. */
  updatedAt?: string;
}

export type ContactDTO = CrmObjectDTO;
export type DealDTO = CrmObjectDTO;

export interface GetContactInput {
  contactId: string;
  /** CRM properties to fetch (e.g. `["email", "firstname"]`). */
  properties?: string[];
}

export type GetContactResult = ContactDTO;

/** One filter in a HubSpot search filter group. */
export interface SearchFilter {
  propertyName: string;
  /** HubSpot operator, e.g. "EQ", "CONTAINS_TOKEN", "GTE". */
  operator: string;
  value?: string;
  values?: string[];
}

/** A group of filters ANDed together; groups are ORed with each other. */
export interface SearchFilterGroup {
  filters: SearchFilter[];
}

export interface SearchContactsInput {
  /** Free-text query. Mutually usable with `filterGroups`. */
  query?: string;
  /** Structured filter groups passed through to the HubSpot search API. */
  filterGroups?: SearchFilterGroup[];
  /** CRM properties to return on each match. */
  properties?: string[];
  /** Max results (HubSpot caps at 100 per page). */
  limit?: number;
}

export interface SearchContactsResult {
  contacts: ContactDTO[];
}

export interface UpdateDealInput {
  dealId: string;
  /** CRM deal properties to set (e.g. `{ amount: "5000" }`). */
  properties: { [k: string]: string };
}

export type UpdateDealResult = DealDTO;

export interface MoveDealStageInput {
  dealId: string;
  /** Target deal stage id (e.g. "closedwon"). */
  stage: string;
}

export type MoveDealStageResult = DealDTO;

export interface CreateCompanyInput {
  name: string;
  /** Primary company domain (e.g. "acme.com"). */
  domain?: string;
  /** Additional CRM company properties (industry, city, …). */
  properties?: { [k: string]: string };
}

export interface CreateCompanyResult {
  companyId: string;
  name?: string;
  domain?: string;
}

export interface CreateTaskInput {
  /** Task title (`hs_task_subject`). */
  subject: string;
  /** Task body (`hs_task_body`). */
  body?: string;
  /** Due/effective time (`hs_timestamp`); ISO string. Defaults to now. */
  timestamp?: string;
  /** When set, the task is associated to this contact. */
  contactId?: string;
}

export interface CreateTaskResult {
  taskId: string;
}

export interface AddToListInput {
  listId: string;
  contactId: string;
}

export interface AddToListResult {
  listId: string;
  /** true when the contact was newly added to the list. */
  added: boolean;
}
