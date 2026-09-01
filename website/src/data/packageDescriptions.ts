export const packageDescriptions: Readonly<Record<string, string>> = {
  agent:
    "Run a ReAct loop as durable steps: plan, call a tool, reflect, and resume where a crash left off.",
  braintrust:
    "Keep eval datasets, run experiments, gather human review, and fail a release that regresses.",
  browserbase:
    "Drive a managed headless browser one checkpointed action at a time, then read the recording.",
  cloudflare:
    "Purge cached content, manage DNS, deploy Workers, and record edge release state.",
  cloudinary:
    "Upload, transform, inspect, and delete media assets.",
  contentful:
    "Read and publish entries, update structured content, and manage assets in Contentful spaces.",
  datadog:
    "Read and mute monitors, open and close incidents, schedule downtime, and post events.",
  discord:
    "Post messages, open threads, and park a run until someone clicks a button.",
  e2b:
    "Run code and shell commands in an isolated sandbox, pushing files in and reading results out.",
  elevenlabs:
    "Generate speech and sound, clone and manage voices, and wait out long audio jobs.",
  exa:
    "Search the web with neural search, get cited answers, and run long research agents and Websets.",
  figma:
    "Inspect design files, export frames, and read or respond to design review comments.",
  firecrawl:
    "Crawl, scrape, search, map, and extract structured information from websites.",
  gcal:
    "Create events, find open slots across calendars, answer invitations, and list a day.",
  gdrive:
    "Upload, find, download, and export files stored in Google Drive.",
  github:
    "Automate issues, pull requests, reviews, repository files, labels, merges, and Actions workflows.",
  gitlab:
    "Automate merge requests, issues, comments, repository files, and merge readiness in GitLab.",
  gmail:
    "Search mail, create drafts, apply labels, send messages, and build email-driven workflows.",
  http:
    "Call JSON APIs, poll asynchronous endpoints, and verify signed webhook payloads.",
  hubspot:
    "Sync contacts, record customer activity, and create or update sales deals.",
  intercom:
    "Read support conversations, reply to customers, tag users, and create support tickets.",
  jira:
    "Create and transition issues, add comments, and search Jira projects with JQL.",
  langsmith:
    "Log LangChain runs against a dataset, compare two experiments, and gate on the diff.",
  launchdarkly:
    "Read and flip feature flags, route a change through approval, and schedule the rollout.",
  linear:
    "Create and move issues, add comments, inspect cycles, and connect pull requests to work.",
  llm:
    "Classify, summarize, generate, extract, translate, moderate, and rank text across model providers.",
  notion:
    "Query databases, create or update pages, append content, and convert pages to Markdown.",
  pagerduty:
    "Trigger, acknowledge, resolve, and annotate incidents in automated response workflows.",
  pinecone:
    "Upsert, query, fetch, and delete vectors, and run bulk imports that outlive one call.",
  posthog:
    "Capture events, evaluate feature flags, query analytics, export data, and add annotations.",
  "render-kv":
    "Store shared workflow state, counters, expirations, and distributed locks on Render Key Value.",
  "render-postgres":
    "Query and update Render Postgres, run transactions, perform upserts, and apply migrations.",
  render:
    "Deploy, scale, suspend, inspect, and provision services and data stores through the Render API.",
  replicate:
    "Run any hosted model by id, kick off training, and wait for the generated output.",
  resend:
    "Send transactional email, render templates, and pause workflows until a reply arrives.",
  salesforce:
    "Query with SOQL, upsert records, and push or pull data through Bulk API 2.0 jobs.",
  sanity:
    "Query and mutate documents, publish structured content, and upload media assets to Sanity.",
  scrape:
    "Fetch a page with plain `fetch` and pull out the readable text or a structured field.",
  sentry:
    "Find new errors, inspect issue details, assign ownership, and resolve incidents in Sentry.",
  shopify:
    "Read orders, fulfill them, and adjust inventory levels.",
  slack:
    "Post and edit messages, work threads and reactions, upload files, and wait on a human to react or reply.",
  snowflake:
    "Run SQL against the Snowflake SQL API, submit long statements, and collect results as they finish.",
  strapi:
    "Read, create, update, and delete content entries, and upload media to Strapi.",
  stripe:
    "Inspect failed invoices, retry payments, run recovery steps, and issue refunds.",
  twilio:
    "Send SMS, wait for delivery, reply in a conversation, and run phone verification.",
  workos:
    "Manage organizations, invitations, directory users, and enterprise identity events.",
  zendesk:
    "Create, update, and answer tickets, search them, and run bulk jobs and incremental exports.",
};
