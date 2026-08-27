import { task, type TaskContext } from "@renderinc/sdk/workflows";
import { defaultDeps, type HubspotDeps } from "./client.js";
import { HUBSPOT_RETRY } from "./retry.js";
import type { CreateCompanyInput, CreateCompanyResult } from "./types.js";

/** Raw implementation of hubspot.createCompany. */
export async function createCompanyImpl(
  ctx: TaskContext,
  input: CreateCompanyInput,
  deps: HubspotDeps = defaultDeps,
): Promise<CreateCompanyResult> {
  const properties: { [k: string]: string } = {
    ...(input.properties ?? {}),
    name: input.name,
  };
  if (input.domain !== undefined) properties.domain = input.domain;
  const { id, name, domain } = await deps.hubspot.createCompany(properties);
  return { companyId: id, name, domain };
}

/** Create a company. */
export const createCompany = task(
  { name: "hubspot.createCompany", retry: HUBSPOT_RETRY },
  createCompanyImpl,
);
