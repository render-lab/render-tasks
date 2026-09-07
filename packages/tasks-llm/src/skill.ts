import { task } from "@renderinc/sdk/workflows";
import { loadSkillImpl } from "./skillCore.js";
import { LLM_RETRY } from "./retry.js";

// Keep the implementation in a registration-free helper so other task subpaths
// can load skills without registering this task.
/** Load an Agent Skill (SKILL.md) from an installed name, file, URL, or GitHub source. */
export const loadSkill = task({ name: "llm.loadSkill", retry: LLM_RETRY }, loadSkillImpl);
