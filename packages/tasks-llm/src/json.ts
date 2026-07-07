/**
 * Best-effort JSON extraction from an LLM response. Tries the whole (fence-
 * stripped) string first, then falls back to the first balanced `{...}` span.
 * Returns null if nothing parses — callers decide the default.
 *
 * Prompt-based JSON is deliberately provider-neutral: it works identically
 * across the Anthropic SDK, the OpenAI SDK, and any OpenAI-compatible gateway,
 * so the llm.* contract doesn't depend on a vendor's structured-output API.
 */
export function extractJson<T = unknown>(text: string): T | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  const candidates = [cleaned];
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first !== -1 && last > first) candidates.push(cleaned.slice(first, last + 1));

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as T;
    } catch {
      // try the next candidate
    }
  }
  return null;
}
