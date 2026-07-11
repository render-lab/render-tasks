// @render-lab/tasks-hubspot — durable HubSpot tasks.
//
// Importing this module registers the hubspot.* tasks (upsertContact,
// logActivity, createDeal, getContact, searchContacts, updateDeal,
// moveDealStage, createCompany, createTask, addToList) with the Workflows
// TaskRegistry as a side effect.

export * from "./types.js";
export {
  hubspotSdkPort,
  defaultDeps,
  type HubspotPort,
  type HubspotDeps,
} from "./client.js";
export { HUBSPOT_RETRY } from "./retry.js";
export { upsertContact, upsertContactImpl } from "./upsertContact.js";
export { logActivity, logActivityImpl } from "./logActivity.js";
export { createDeal, createDealImpl } from "./createDeal.js";
export { getContact, getContactImpl } from "./getContact.js";
export { searchContacts, searchContactsImpl } from "./searchContacts.js";
export { updateDeal, updateDealImpl } from "./updateDeal.js";
export { moveDealStage, moveDealStageImpl } from "./moveDealStage.js";
export { createCompany, createCompanyImpl } from "./createCompany.js";
export { createTask, createTaskImpl } from "./createTask.js";
export { addToList, addToListImpl } from "./addToList.js";
