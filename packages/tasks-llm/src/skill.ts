import { task } from "@renderinc/sdk/workflows";
import { loadSkillImpl } from "./skillCore.js";
import { LLM_RETRY } from "./retry.js";

/**
 * llm.loadSkill — load an Agent Skill (SKILL.md) from a pinned source so any
 * workflow can compose it with any other task. complete/chatTurn accept a
 * `skills` option that does this inline; this standalone task is for everything
 * else (inspecting a skill, injecting into extract instructions, etc.).
 *
 * All logic lives in skillCore.ts (no task registration) so that complete.ts /
 * chatTurn.ts can import it while their subpaths keep registering only their
 * own task. See classifyImpl for the *Impl export rationale.
 */
export const loadSkill = task({ name: "llm.loadSkill", retry: LLM_RETRY }, loadSkillImpl);
