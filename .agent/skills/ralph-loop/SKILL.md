---
name: ralph-loop
description: Controlled Ralph-style iterative development loop for Antigravity (bounded iterations, test-gated progression, no destructive auto-changes)
---

# Controlled Ralph-Style Development Loop

Use this workflow instead of `wiggumdev/ralph` (which only supports ACP adapters for Claude Code, OpenCode, Gemini CLI, and GitHub Copilot CLI, not Antigravity natively).

## Rules
- Maximum **5 iterations** per task before pausing for human/architectural review.
- **No destructive changes** (never drop databases, reset git history, or weaken safety tests to pass).
- Every iteration must end with an explicit verification command (`vitest`, `tsc`, or `playwright`).
- Record learnings in `.planning/LEARNINGS.md` after each failure/fix cycle.

## Loop Steps
1. **Read current task** from `.planning/ROADMAP.md` or active phase plan.
2. **Implement one small, focused slice** (single module, endpoint, or component).
3. **Run tests & typecheck** (`npm test` / `tsc --noEmit`).
4. **Inspect failures** from actual command output (do not guess).
5. **Fix failures** targeted to the root cause.
6. **Record learnings** in `.planning/LEARNINGS.md` (what failed, why, how fixed).
7. **Verify completion** (all relevant tests + build pass).
8. **Move to the next task** only after verification passes.
