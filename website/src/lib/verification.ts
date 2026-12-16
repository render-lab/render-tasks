export interface Check {
  kind: "live" | "hosted-live" | "hosted-fixture";
  recordedAt: string;
  tasks: string[];
  evidence: string;
}

export interface Verification {
  schemaVersion: number;
  checks: Check[];
}

export function validateVerification(data: unknown, names: Set<string>): asserts data is Verification {
  if (!data || typeof data !== "object" || !("schemaVersion" in data) ||
      data.schemaVersion !== 1 || !("checks" in data) || !Array.isArray(data.checks)) {
    throw new Error("Expected verification schema version 1 and a list of checks");
  }
  for (const check of data.checks) {
    if (!check || typeof check !== "object" || Object.keys(check).length !== 4 ||
        !["live", "hosted-live", "hosted-fixture"].includes(check.kind) ||
        typeof check.evidence !== "string" || !check.evidence.trim() ||
        !Array.isArray(check.tasks) || !check.tasks.length ||
        new Set(check.tasks).size !== check.tasks.length) {
      throw new Error("Invalid verification record or duplicate task in a check");
    }
    const date = new Date(check.recordedAt);
    if (typeof check.recordedAt !== "string" || !Number.isFinite(date.getTime()) ||
        date > new Date() || date.toISOString().slice(0, 10) !== check.recordedAt) {
      throw new Error(`Invalid verification date: ${check.recordedAt}`);
    }
    for (const name of check.tasks) {
      if (!names.has(name)) throw new Error(`Unknown verification task: ${name}`);
    }
  }
}

export function taskEvidence(data: Verification, name: string) {
  const checks = data.checks
    .filter((check) => check.tasks.includes(name))
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  const live = checks.find((check) => check.kind !== "hosted-fixture");
  const hosted = checks.find((check) => check.kind === "hosted-live");
  const fixture = checks.find((check) => check.kind === "hosted-fixture");
  return { live, hosted, fixture };
}

export const levels = ["Hosted verified", "Partially verified", "Unit tested"] as const;
export type Level = (typeof levels)[number];

export function verificationLevel(rows: { live: number; hosted: number; total: number }[]): Level {
  if (rows.length && rows.every((row) => row.total > 0 && row.hosted === row.total)) {
    return "Hosted verified";
  }
  return rows.some((row) => row.live > 0) ? "Partially verified" : "Unit tested";
}

export function coverage(data: Verification, names: string[]) {
  const results = names.map((name) => taskEvidence(data, name));
  const live = results.filter((result) => result.live).length;
  const hosted = results.filter((result) => result.hosted).length;
  const lastLive = results.map((result) => result.live?.recordedAt).filter(Boolean).sort().at(-1);
  const status = verificationLevel([{ live, hosted, total: names.length }]);
  return { status, live, hosted, lastLive, total: names.length };
}
