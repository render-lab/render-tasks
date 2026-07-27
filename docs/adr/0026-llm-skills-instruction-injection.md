# ADR-0026: llm skills are pinned instruction injection, not a full harness

- **Status:** Accepted
- **Date:** 2026-07-27
- **Deciders:** Render Tasks maintainers
- **Amended:** 2026-07-27 — added the bare-name source form: a skill installed in
  the consumer repo by the skills CLI (`npx skills add owner/repo`, skills.sh) is
  referenced by name and resolved as `<dir>/<name>/SKILL.md` across `SKILLS_PATH`
  or `.agents/skills` → `.claude/skills` → `skills/`. Install-time tooling belongs
  to the CLI; the pack only reads the directory convention (no shell-out, no
  network), and the consumer's git commit remains the pin.

## Context

Workflows want generated content to go through Agent Skills (SKILL.md files, e.g.
petergyang/no-ai-slop) the way Claude Code runs them. Consumers were vendoring skill
text as string constants per repo — a per-skill hack in every consumer. A skill "runs"
in a harness by having its instruction file loaded into model context at the right
moment; durable tasks have no harness, but the instruction half is mechanical.

Full skill semantics also include executable scripts and `references/` files the model
can explore. Those require a sandboxed agent loop with tool use — Claude Agent SDK
territory, not something a single durable task should emulate.

## Decision

`@render-lab/tasks-llm` gains a minimal, generic skill loader:

- `llm.loadSkill` (impl in `skillCore.ts`, registration in `skill.ts` to preserve the
  ADR-style subpath isolation): resolves a **pinned** source —
  `github:owner/repo@<sha>[#path]` (raw.githubusercontent, path defaults to SKILL.md),
  `https://...`, or `file:<path>` (vendored, cwd-relative) — caps the text (default
  32k chars), parses frontmatter `name`/`description`, and caches per process by source.
- `complete` and `chatTurn` accept `skills?: string[]`: each source is loaded and its
  verbatim text injected as `# Skill: <name>` blocks **before** the caller's `system`,
  in list order. The caller's `system` comes last and wins on conflict.
- IO is injectable (`SkillDeps { fetchText, readTextFile }`) mirroring `LlmDeps.chat`.

Explicitly out of scope: executing skill scripts, loading `references/` trees, and
skill auto-selection. Other prompt-taking tasks (extract, classify, …) compose via
`llm.loadSkill` rather than growing a `skills` option.

## Consequences

- Any workflow can run any skill on any generated text with one input field, and the
  skill text in the prompt is exactly the published SKILL.md — no paraphrase drift.
- Pinning is the contract: a skill is part of the prompt, so it is treated like a
  dependency (sha-pinned or vendored), never a moving branch. This also keeps the
  process cache trivially correct.
- Consumers that must keep third parties out of the prompt path vendor the file and
  use `file:` — the loader doesn't care where the text lives.
- If a workflow ever needs script-running skills, that is an agent-loop feature
  (Claude Agent SDK / a future tasks-agent pack), not an extension of this loader.
