import { describe, expect, it } from "vitest";
import { coverage, verificationLevel, taskEvidence, validateVerification, type Verification } from "./verification.js";

const check = {
  recordedAt: "2026-09-04",
  tasks: ["example.read"],
  evidence: "Read a public item.",
};
const names = ["example.read", "example.write"];
const live = { ...check, kind: "live" as const };
const hosted = { ...check, kind: "hosted-live" as const };
const fixture = { ...check, kind: "hosted-fixture" as const, recordedAt: "2026-12-10" };

describe("verification records", () => {
  it("counts unique operations and keeps simulations separate from real service dates", () => {
    const data: Verification = { schemaVersion: 1, checks: [fixture, live, hosted] };
    expect(coverage(data, names)).toEqual({
      status: "Partially verified", live: 1, hosted: 1, lastLive: check.recordedAt, total: 2,
    });
    expect(taskEvidence(data, names[0]).fixture).toEqual(fixture);
    expect(coverage({ ...data, checks: [fixture] }, names)).toMatchObject({
      status: "Unit tested", live: 0, hosted: 0, lastLive: undefined,
    });
  });

  it("requires hosted evidence for every operation before promoting a pack", () => {
    const data: Verification = { schemaVersion: 1, checks: [{ ...live, tasks: names }] };
    expect(coverage(data, names).status).toBe("Partially verified");
    data.checks.push({ ...hosted, tasks: names });
    expect(coverage(data, names).status).toBe("Hosted verified");
  });

  it("only promotes a combined label when both languages have full hosted coverage", () => {
    const full = { live: 3, hosted: 3, total: 3 };
    const local = { ...full, hosted: 0 };
    const unit = { ...local, live: 0 };
    expect(verificationLevel([full, full])).toBe("Hosted verified");
    expect(verificationLevel([full, local])).toBe("Partially verified");
    expect(verificationLevel([local, unit])).toBe("Partially verified");
    expect(verificationLevel([unit, unit])).toBe("Unit tested");
  });

  it.each([
    { kind: "passed" }, { tasks: [] }, { tasks: ["unknown.task"] },
    { tasks: [names[0], names[0]] }, { evidence: " " }, { recordedAt: "2026-02-29" },
    { recordedAt: "2999-01-01" }, { token: "unexpected" },
  ])("rejects malformed or unmapped evidence %j", (changes) => {
    const data = { schemaVersion: 1, checks: [{ ...live, ...changes }] };
    expect(() => validateVerification(data, new Set(names))).toThrow();
  });
});
