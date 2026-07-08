import type { TemplateResult } from "./types.js";

/** Escape the five characters that are unsafe in HTML text/attribute content. */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Substitute `{{key}}` placeholders with values from `data`. */
function substitute(
  template: string,
  data: Record<string, string | number | boolean>,
): string {
  return template.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (match, key: string) => {
    const value = data[key];
    return value === undefined ? match : String(value);
  });
}

/**
 * Pure template renderer: substitute `{{var}}` in subject + body, then produce a
 * plain-text render and a minimal, escaped HTML render (`<p>` per non-empty line).
 */
export function renderTemplate(
  subject: string,
  body: string,
  data: Record<string, string | number | boolean> = {},
): TemplateResult {
  const renderedSubject = substitute(subject, data);
  const text = substitute(body, data);
  const html = text
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("\n");
  return { subject: renderedSubject, text, html };
}
