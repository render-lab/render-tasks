export const categoryOrder = [
  "AI & agents",
  "Developer tools",
  "Communication",
  "Productivity",
  "CRM & support",
  "Commerce & payments",
  "Content & CMS",
  "Data & infrastructure",
  "Other",
] as const;

export type Category = (typeof categoryOrder)[number];

/** Lucide icon name for each category. */
export const categoryIcons: Readonly<Record<Category, string>> = {
  "AI & agents": "lucide:bot",
  "Developer tools": "lucide:wrench",
  Communication: "lucide:message-square",
  Productivity: "lucide:calendar-check",
  "CRM & support": "lucide:headset",
  "Commerce & payments": "lucide:credit-card",
  "Content & CMS": "lucide:file-text",
  "Data & infrastructure": "lucide:database",
  Other: "lucide:box",
};

/** Category for each task-pack slug. Keep in sync as packs are added. */
export const packageCategories: Readonly<Record<string, Category>> = {
  agent: "AI & agents",
  llm: "AI & agents",
  exa: "AI & agents",
  firecrawl: "AI & agents",
  scrape: "AI & agents",
  pinecone: "AI & agents",
  browserbase: "AI & agents",
  e2b: "AI & agents",
  langsmith: "AI & agents",
  braintrust: "AI & agents",
  replicate: "AI & agents",
  elevenlabs: "AI & agents",
  cloudinary: "AI & agents",

  github: "Developer tools",
  gitlab: "Developer tools",
  linear: "Developer tools",
  jira: "Developer tools",
  sentry: "Developer tools",
  figma: "Developer tools",
  datadog: "Developer tools",
  pagerduty: "Developer tools",
  launchdarkly: "Developer tools",
  workos: "Developer tools",

  slack: "Communication",
  discord: "Communication",
  resend: "Communication",
  twilio: "Communication",
  gmail: "Communication",

  gcal: "Productivity",
  gdrive: "Productivity",
  notion: "Productivity",

  hubspot: "CRM & support",
  salesforce: "CRM & support",
  intercom: "CRM & support",
  zendesk: "CRM & support",
  posthog: "CRM & support",

  stripe: "Commerce & payments",
  shopify: "Commerce & payments",

  sanity: "Content & CMS",
  strapi: "Content & CMS",
  contentful: "Content & CMS",

  render: "Data & infrastructure",
  "render-postgres": "Data & infrastructure",
  "render-kv": "Data & infrastructure",
  http: "Data & infrastructure",
  cloudflare: "Data & infrastructure",
  snowflake: "Data & infrastructure",
};

export function categoryForSlug(slug: string): Category {
  return packageCategories[slug] ?? "Other";
}
