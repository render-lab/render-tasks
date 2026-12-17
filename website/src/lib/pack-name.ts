const names: Record<string, string> = {
  e2b: "E2B",
  elevenlabs: "ElevenLabs",
  gcal: "Google Calendar",
  gdrive: "Google Drive",
  github: "GitHub",
  gitlab: "GitLab",
  gmail: "Gmail",
  http: "HTTP",
  hubspot: "HubSpot",
  langsmith: "LangSmith",
  launchdarkly: "LaunchDarkly",
  llm: "LLM",
  pagerduty: "PagerDuty",
  posthog: "PostHog",
  "render-kv": "Render Key Value",
  "render-postgres": "Render Postgres",
  workos: "WorkOS",
};

export function packName(slug: string): string {
  return names[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1);
}
