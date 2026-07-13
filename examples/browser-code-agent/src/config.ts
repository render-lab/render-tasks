import { createHash } from "node:crypto";

/** Overrides accepted per run; anything omitted falls back to env, then defaults. */
export interface BrowserCodeAgentInput {
  url?: string;
  selector?: string;
  analysisCode?: string;
  idempotencyKey?: string;
}

export interface BrowserCodeAgentConfig {
  url: string;
  selector: string;
  analysisCode: string;
  idempotencyKey: string;
}

const DEFAULT_URL = "https://example.com";
const DEFAULT_SELECTOR = "body";

/**
 * The fixed analysis run inside the E2B sandbox when the caller supplies no
 * `analysisCode`. It reads only the two files the pipeline stages
 * (`/work/page.json` and `/work/screenshot.png`) and writes `/work/report.md`.
 * The code never receives the extracted text or screenshot bytes inline — it
 * reaches them through the sandbox filesystem, so nothing large crosses the
 * `runCode` task boundary.
 */
export const DEFAULT_ANALYSIS_CODE = `import json, os

with open("/work/page.json", encoding="utf-8") as f:
    page = json.load(f)

text = page.get("text", "")
has_screenshot = os.path.exists("/work/screenshot.png")
lines = [
    "# Page report",
    "",
    f"- URL: {page.get('url', '')}",
    f"- Title: {page.get('title', '')}",
    f"- Screenshot captured: {'yes' if has_screenshot else 'no'}",
    f"- Word count: {len(text.split())}",
    "",
    "## Extracted text (first 500 chars)",
    "",
    text[:500],
    "",
]

os.makedirs("/work", exist_ok=True)
with open("/work/report.md", "w", encoding="utf-8") as f:
    f.write("\\n".join(lines))
print("report written")
`;

/**
 * Resolve run config from per-run overrides, then environment, then defaults.
 *
 * The `idempotencyKey` defaults to a SHA-256 of `${url}:${selector}` so a
 * retried run reconnects to the same browser session and sandbox instead of
 * spinning up (and billing for) a second one. The pipeline derives per-vendor
 * keys (`${key}:browser`, `${key}:sandbox`) from it.
 */
export function loadConfig(
  input: BrowserCodeAgentInput = {},
  env: NodeJS.ProcessEnv = process.env,
): BrowserCodeAgentConfig {
  const url = input.url ?? env.BROWSER_CODE_URL ?? DEFAULT_URL;
  const selector = input.selector ?? env.BROWSER_CODE_SELECTOR ?? DEFAULT_SELECTOR;
  const analysisCode = input.analysisCode ?? DEFAULT_ANALYSIS_CODE;
  const idempotencyKey =
    input.idempotencyKey ??
    createHash("sha256").update(`${url}:${selector}`).digest("hex");
  return { url, selector, analysisCode, idempotencyKey };
}
