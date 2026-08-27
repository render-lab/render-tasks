import { fakeCtx } from "@render-lab/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearSkillCache,
  composeSystemWithSkills,
  loadSkillImpl,
  skillPromptSection,
  type SkillDeps,
} from "../src/skillCore.js";

const SKILL_MD = `---
name: no-ai-slop
description: Edit drafts into sharper writing.
---

# No AI slop

You are a sharp human editor.`;

function fakeDeps(overrides: Partial<SkillDeps> = {}): SkillDeps & { fetched: string[]; read: string[] } {
  const fetched: string[] = [];
  const read: string[] = [];
  return {
    fetched,
    read,
    fetchText: async (url: string) => {
      fetched.push(url);
      return SKILL_MD;
    },
    readTextFile: async (path: string) => {
      read.push(path);
      return SKILL_MD;
    },
    ...overrides,
  };
}

beforeEach(() => clearSkillCache());

describe("loadSkillImpl sources", () => {
  it("github: resolves to raw.githubusercontent with SKILL.md as the default path", async () => {
    const deps = fakeDeps();
    const skill = await loadSkillImpl(fakeCtx(), { source: "github:petergyang/no-ai-slop@a80787f" }, deps);
    expect(deps.fetched).toEqual(["https://raw.githubusercontent.com/petergyang/no-ai-slop/a80787f/SKILL.md"]);
    expect(skill.name).toBe("no-ai-slop");
    expect(skill.description).toBe("Edit drafts into sharper writing.");
    expect(skill.text).toBe(SKILL_MD);
  });

  it("github: honours an explicit #path", async () => {
    const deps = fakeDeps();
    await loadSkillImpl(fakeCtx(), { source: "github:anthropics/skills@abc123#writing/humanize/SKILL.md" }, deps);
    expect(deps.fetched).toEqual(["https://raw.githubusercontent.com/anthropics/skills/abc123/writing/humanize/SKILL.md"]);
  });

  it("github: without a pinned ref is rejected", async () => {
    await expect(loadSkillImpl(fakeCtx(), { source: "github:owner/repo" }, fakeDeps())).rejects.toThrow(/pinned-sha/);
  });

  it("https: fetches the URL as-is", async () => {
    const deps = fakeDeps();
    await loadSkillImpl(fakeCtx(), { source: "https://example.com/x/SKILL.md" }, deps);
    expect(deps.fetched).toEqual(["https://example.com/x/SKILL.md"]);
  });

  it("file: reads from the service filesystem", async () => {
    const deps = fakeDeps();
    await loadSkillImpl(fakeCtx(), { source: "file:skills/no-ai-slop/SKILL.md" }, deps);
    expect(deps.read).toEqual(["skills/no-ai-slop/SKILL.md"]);
  });

  it("rejects unknown schemes", async () => {
    await expect(loadSkillImpl(fakeCtx(), { source: "ftp://nope" }, fakeDeps())).rejects.toThrow(/unsupported skill source/);
  });

  it("bare name: resolves against the default search dirs in order", async () => {
    const deps = fakeDeps({
      readTextFile: async (path: string) => {
        if (path === ".claude/skills/demo/SKILL.md") return SKILL_MD;
        throw new Error("ENOENT");
      },
    });
    const skill = await loadSkillImpl(fakeCtx(), { source: "demo" }, deps);
    expect(skill.text).toBe(SKILL_MD);
  });

  it("bare name: SKILLS_PATH overrides the search dirs", async () => {
    const tried: string[] = [];
    const deps = fakeDeps({
      readTextFile: async (path: string) => {
        tried.push(path);
        if (path.startsWith("vendor/skills")) return SKILL_MD;
        throw new Error("ENOENT");
      },
    });
    process.env.SKILLS_PATH = "vendor/skills";
    try {
      await loadSkillImpl(fakeCtx(), { source: "demo" }, deps);
    } finally {
      delete process.env.SKILLS_PATH;
    }
    expect(tried).toEqual(["vendor/skills/demo/SKILL.md"]);
  });

  it("bare name: a miss lists every path it tried", async () => {
    const deps = fakeDeps({
      readTextFile: async () => {
        throw new Error("ENOENT");
      },
    });
    await expect(loadSkillImpl(fakeCtx(), { source: "ghost" }, deps)).rejects.toThrow(
      /\.agents\/skills\/ghost\/SKILL\.md.*\.claude\/skills\/ghost\/SKILL\.md.*skills\/ghost\/SKILL\.md/,
    );
  });

  it("bare name: rejects path traversal", async () => {
    for (const bad of ["../evil", "a/b", "a\\b", ""]) {
      await expect(loadSkillImpl(fakeCtx(), { source: bad }, fakeDeps())).rejects.toThrow(/bad skill name|unsupported|empty/);
    }
  });

  it("rejects an empty skill", async () => {
    const deps = fakeDeps({ readTextFile: async () => "   " });
    await expect(loadSkillImpl(fakeCtx(), { source: "file:empty.md" }, deps)).rejects.toThrow(/empty/);
  });
});

describe("loadSkillImpl behavior", () => {
  it("caps the text at maxChars", async () => {
    const skill = await loadSkillImpl(fakeCtx(), { source: "file:s.md", maxChars: 10 }, fakeDeps());
    expect(skill.text.length).toBe(10);
  });

  it("caches by source: the second load does not re-read", async () => {
    const deps = fakeDeps();
    await loadSkillImpl(fakeCtx(), { source: "file:s.md" }, deps);
    await loadSkillImpl(fakeCtx(), { source: "file:s.md" }, deps);
    expect(deps.read).toEqual(["s.md"]);
  });

  it("tolerates missing frontmatter", async () => {
    const deps = fakeDeps({ readTextFile: async () => "# Just a heading\n\nBody." });
    const skill = await loadSkillImpl(fakeCtx(), { source: "file:bare.md" }, deps);
    expect(skill.name).toBe("");
    expect(skill.text).toContain("Just a heading");
  });
});

describe("skillPromptSection / composeSystemWithSkills", () => {
  it("labels each skill and preserves list order", async () => {
    const deps = fakeDeps();
    const a = await loadSkillImpl(fakeCtx(), { source: "file:a.md" }, deps);
    const section = skillPromptSection([{ ...a, name: "first" }, { ...a, name: "second" }]);
    expect(section.indexOf("# Skill: first")).toBeLessThan(section.indexOf("# Skill: second"));
  });

  it("falls back to the source when a skill has no name", async () => {
    const deps = fakeDeps({ readTextFile: async () => "no frontmatter here" });
    const skill = await loadSkillImpl(fakeCtx(), { source: "file:x.md" }, deps);
    expect(skillPromptSection([skill])).toContain("# Skill: file:x.md");
  });

  it("injects skills BEFORE the caller system prompt (caller wins on conflict)", async () => {
    const system = await composeSystemWithSkills(fakeCtx(), ["file:s.md"], "caller rules", fakeDeps());
    expect(system).toBeDefined();
    expect(system!.indexOf("sharp human editor")).toBeLessThan(system!.indexOf("caller rules"));
    expect(system!.endsWith("caller rules")).toBe(true);
  });

  it("returns the system untouched when no skills are given", async () => {
    expect(await composeSystemWithSkills(fakeCtx(), undefined, "sys", fakeDeps())).toBe("sys");
    expect(await composeSystemWithSkills(fakeCtx(), [], undefined, fakeDeps())).toBeUndefined();
  });
});
