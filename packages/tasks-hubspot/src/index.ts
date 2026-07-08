// @render-lab/tasks-hubspot — durable HubSpot tasks.
//
// Importing this module registers hubspot.upsertContact, hubspot.logActivity,
// and hubspot.createDeal with the Workflows TaskRegistry as a side effect.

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
