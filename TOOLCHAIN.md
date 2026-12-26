# Twiggy Genie — Engineering Toolchain Verification

Verified on **2026-12-26** on macOS (`arm64`).

## 1. GSD (Get Shit Done)
- **GitHub Repository:** https://github.com/gsd-build/get-shit-done
- **Installed Version:** `1.42.3` (`get-shit-done-cc`)
- **Installation Method:** `npx --yes get-shit-done-cc --antigravity --local`
- **Configuration Location:** `./.agent/` (`.agent/get-shit-done/VERSION`, `.agent/settings.json`, `.agent/skills/`, `.agent/agents/`, `.agent/hooks/`), plus `gsd-sdk` linked at `/Users/ankitjaiswal/.local/bin/gsd-sdk`
- **Authentication Status:** Not required (local framework)
- **Actual Working Capabilities:** 67 GSD skills (`/gsd-new-project`, `/gsd-plan-phase`, `/gsd-execute-phase`, `/gsd-verify-work`, etc.), 35 specialized agents, prompt-injection & read-before-edit hooks, and `gsd-sdk`.
- **Compatibility Limitations:** `get-shit-done-cc@1.42.3` prints an npm deprecation notice, though the installed Antigravity skills, agents, and hooks are intact and functional.

## 2. CodeRabbit
- **GitHub Repository:** https://github.com/coderabbitai/antigravity-plugin (Antigravity Marketplace ID: `antigravity-plugins-partners/plugin/coderabbit`) & CodeRabbit CLI
- **Installed Version:** CodeRabbit CLI `1.20261221.1`
- **Installation Method:** `brew install coderabbit` (installed to `/opt/homebrew/bin/coderabbit`). `agy` CLI was not present (`agy not found`), and `coderabbitai/antigravity-plugin` README returned 404; the Antigravity Marketplace plugin `antigravity-plugins-partners/plugin/coderabbit` is available to add via the Antigravity UI.
- **Configuration Location:** `/opt/homebrew/bin/coderabbit`
- **Authentication Status:** **Signed out** (`coderabbit auth status` → `Status: signed out`; requires `coderabbit auth login` or `CODERABBIT_API_KEY` before running remote AI code reviews).
- **Actual Working Capabilities:** `coderabbit review`, `coderabbit verify`, `coderabbit --agent` (once authenticated).
- **Compatibility Limitations:** Cannot execute remote CodeRabbit reviews until authenticated (`coderabbit auth login` or `CODERABBIT_API_KEY`).

## 3. Ralph Wiggum (`wiggumdev/ralph`)
- **GitHub Repository:** https://github.com/wiggumdev/ralph
- **Installed Version:** **Not installed** (incompatible with Antigravity)
- **Evaluation Findings:** Inspected `https://raw.githubusercontent.com/wiggumdev/ralph/main/README.md`. Supported ACP adapters are strictly:
  - Claude Code (`claude-agent-acp`)
  - OpenCode (`opencode acp`)
  - Gemini CLI (`gemini --experimental-acp`, Under Development)
  - GitHub Copilot CLI (`copilot --acp`)
- **Replacement / Antigravity Workflow:** Implemented a bounded, test-gated Ralph-style development loop skill at [SKILL.md](file:///Users/ankitjaiswal/anti%20files/.agent/skills/ralph-loop/SKILL.md) (max 5 iterations per task, no destructive auto-changes, learnings logged to `.planning/LEARNINGS.md`).
- **Compatibility Limitations:** `wiggumdev/ralph` has no native Antigravity adapter and cannot control the Antigravity agent directly.

## 4. Playwright
- **GitHub Repository:** https://github.com/microsoft/playwright
- **Installed Version:** `1.66.1` (`@playwright/test` and `playwright`)
- **Installation Method:** `npm install -D @playwright/test playwright && npx playwright install chromium`
- **Configuration Location:** `package.json` (`devDependencies`) and browser binaries at `/Users/ankitjaiswal/Library/Caches/ms-playwright/` (`Chrome for Testing 161.0.8219.4` / `chromium v1260` + headless shell)
- **Authentication Status:** Not required
- **Actual Working Capabilities:** Headless/headed Chromium browser automation, end-to-end UI tests, responsive layout checks, streaming chat & cart verification.
- **Compatibility Limitations:** Only Chromium was downloaded (Firefox/WebKit skipped to save time/disk; can be added with `npx playwright install`).

## 5. Context7
- **GitHub Repository:** https://github.com/upstash/context7
- **Installed Version:** `@upstash/context7-mcp` `4.9.20` (verified via `npx -y @upstash/context7-mcp --version`)
- **Installation Method:** Available on demand via `npx -y @upstash/context7-mcp` and as Antigravity Marketplace plugin `antigravity-plugins-partners/plugin/context7` (not yet added to `~/.gemini/antigravity/`).
- **Configuration Location:** Not yet wired into `~/.gemini/antigravity/mcp_config.json` (can be added via the Antigravity Marketplace plugin card).
- **Authentication Status:** Public/no-key mode supported; optional `CONTEXT7_API_KEY` for higher rate limits.
- **Actual Working Capabilities:** Up-to-date library documentation lookup for Next.js, TypeScript, Prisma, PostgreSQL, MCP SDK, and Vercel AI SDK when connected as an MCP server.
- **Compatibility Limitations:** Until added via the Antigravity Marketplace plugin card (or configured in Antigravity's MCP settings), Context7 MCP tools are not yet active in the current agent session's tool list.
