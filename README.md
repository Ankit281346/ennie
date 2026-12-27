# Twiggy Genie — MCP-Native Autonomous Food Commerce Platform

Twiggy Genie is an AI-powered food ordering platform built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, **Node.js + Fastify**, **PostgreSQL + Prisma**, **Official TypeScript MCP SDK**, and **Vercel AI SDK**. Every dietary restriction, allergen check, budget guard, ETA calculation, and checkout confirmation is enforced server-side inside transactional backend code—never solely in AI prompts.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for system diagrams, Prisma data model, confirmation lifecycle, security boundaries, and architectural trade-offs.

---

## Components

1. **Twiggy Commerce API (`apps/api`, port `4000`)**
   - Auth & Sessions: PostgreSQL-backed `UserSession` records using `HttpOnly`, `SameSite=Lax` cookies (`Secure` on HTTPS/production) + `X-CSRF-Token` validation for browsers, and signed per-user HS256 Bearer tokens for `/mcp` clients. Fails closed in `NODE_ENV=production` if `JWT_SECRET` is unset or equals the dev placeholder.
   - Profiles & Diet Normalization: Supports `veg`, `jain`, `egg`/`eggetarian` (normalized to `egg`), and `nonveg`, allergen alias normalization (`peanuts`/`groundnuts` → `peanut`, `prawns`/`shrimp`/`crab` → `shellfish`, etc.), and conservative missing-metadata checks.
   - Location & ETA: Validates delivery city explicitly against the 6 dataset cities (`Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune`) without silent coordinate fallback, computing `ETA = prep_minutes + travel_time` via Haversine distance.
   - Checkout & Simulator: Single-use expiring `OrderConfirmation` bound to `(userId, cartId, cartVersion, total)` with atomic `consumedAt: null` consumption, `> ₹2,000` high-value acknowledgement, order cancellation, in-memory lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), and `POST /api/eval/token`.
2. **Twiggy Remote MCP Server (`packages/mcp`, Streamable HTTP at `/mcp`)**
   - Exposes all 8 typed MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) with prompt-injection sanitization (`trustLevel: "UNTRUSTED_VENDOR_DATA"`).
3. **Genie AI Web Application (`apps/web`, port `3000`)**
   - 3-column workbench UI with SSE streaming, dark-ink MCP tool trace inspector, verified dish imagery for all 3,000 dataset items, live cart sync, and explicit confirmation (`"yes"` typed in chat records server-side approval via `POST /api/chat`, or two-step **Approve Order → Confirm & Place Order** in the Live Cart panel).

---

## Feature Status

| Feature / Capability | Status | Implementation Notes |
| --- | --- | --- |
| Commerce API & 120-restaurant / 3,000-dish PostgreSQL catalog | **Working** | Seeded from `dataset/twiggy_genie_v1/` via Prisma |
| Isolated `/api/eval/token` (including `eggetarian` → `egg`) | **Working** | Verified by automated Vitest integration suite |
| Cookie + CSRF browser auth & logout revocation | **Working** | Zero tokens in `localStorage`; verified by Playwright + Vitest |
| All 8 Streamable HTTP `/mcp` tools + atomic `OrderConfirmation` | **Working** | Tested via `@modelcontextprotocol/sdk` client & Inspector |
| Typed `"yes"` approval + Approve button in Web Chat | **Working** | `/api/chat` approves only genuine authenticated user turns |
| Prompt injection & dietary/allergen/budget guardrails | **Working** | Tested across all 8 dataset injection kitchens (`R007`–`R118`) |
| Voice Ordering (Speech In & Speech Out) | **Working** | Web Speech API (`en-IN`) mic input + auto-speak toggle & per-message Speak button |
| Hinglish Ordering & Confirmation | **Working** | Natural Hinglish NLU (`kam teekha`, `bina mungfali`, `do plate`) + `"haan"` confirmation |
| Shared Group Orders (`/group/[code]`) | **Working** | PostgreSQL-backed shareable friend link; host diet/allergen guardrails enforced on friend adds & one-click `Sync to Cart` |
| Time-of-Day & Weather Suggestions | **Working** | `GET /api/suggestions/context` combining IST meal window + live Open-Meteo weather (offline safe fallback) |
| Cloud LLM Evaluation (`OPENAI` / `ANTHROPIC` / `GOOGLE`) | **Blocked locally** | Code wired via Vercel AI SDK `streamText` → `/mcp`; blocked awaiting external provider API key in `.env` (fallback rule engine used locally at `$0.00`) |
| Live Cloud Hosting | **Live** | Web: `https://web-xnfs.vercel.app` (Vercel) · API + `/mcp`: `https://ennie-1.onrender.com` (Render Web Service + Render PostgreSQL; note Render Free tier sleeps on inactivity, so warm `/health` before demos) |

---

## Project Setup

### Prerequisites
- Node.js 22+
- PostgreSQL 16+

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Variables
```bash
cp .env.example .env
```
Required in production:
- `DATABASE_URL`: PostgreSQL connection string
- `JWT_SECRET`: Strong random secret (`>= 32` characters; **required** when `NODE_ENV=production`)
- `API_PORT`: Commerce API + `/mcp` port (default `4000`)
- `CORS_ORIGIN`: Allowed browser origin(s) (e.g. `https://your-web-domain` or `http://localhost:3000`)
- `NEXT_PUBLIC_API_URL` / `API_URL`: Commerce API base URL
- `MCP_SERVER_URL`: Remote MCP endpoint (`http://localhost:4000/mcp` or deployed URL + `/mcp`)
- `LLM_PROVIDER`: `auto`, `openai`, `anthropic`, or `google`
- One provider key for live LLM mode: `GOOGLE_GENERATIVE_AI_API_KEY` (`GOOGLE_MODEL=gemini-2.5-flash`), `OPENAI_API_KEY` (supports `OPENAI_BASE_URL` for Groq/OpenAI-compatible APIs), or `ANTHROPIC_API_KEY`

### 3. Database Setup & Dataset Import
```bash
set -a && source .env && set +a
npm run db:generate
npm run db:push
npm run db:seed
```

### 4. Start Locally (or Always-On Production)
```bash
npm run build
npm run dev
```
Production start commands (use an always-on host—never idle serverless functions—so the in-memory order-status simulator timers complete):
```bash
NODE_ENV=production npm run start --workspace=@twiggy/api
NODE_ENV=production npm run start --workspace=@twiggy/web
```

---

## Test Logins & Evaluation Tokens

### Seeded Browser Test Logins (Created by `npm run db:seed`)
| Email | Password | Profile | City | Allergens | Budget |
| --- | --- | --- | --- | --- | --- |
| `veg-demo@twiggy-genie.local` | `demo1234` | `veg` | `Bengaluru` | `peanut` | `₹500` |
| `egg-demo@twiggy-genie.local` | `demo1234` | `egg` (eggetarian) | `Mumbai` | `shellfish` | `₹800` |

Alternatively, click **Quick Profile → Start Isolated Session** on the login screen to spin up a fresh isolated browser session immediately.

### Programmatic `/api/eval/token`
```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "eggetarian",
    "allergens": ["peanuts"],
    "city": "Bengaluru",
    "budget": 500
  }'
```
Accepts `"veg"`, `"jain"`, `"egg"`, `"eggetarian"` (normalized to `"egg"`), and `"nonveg"`. Returns `{ "token": "<jwt>" }`.

---

## Connecting MCP Clients (MCP Inspector / Claude Desktop / Cursor)

```bash
npx @modelcontextprotocol/inspector
```
- **Transport**: Streamable HTTP
- **URL**: `http://localhost:4000/mcp`
- **Header**: `Authorization: Bearer <token-from-/api/eval/token>`

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <your-user-token>"
      }
    }
  }
}
```

### MCP Tools & Confirmation Behavior
1. `search_restaurants` — Open restaurants in supported cities with ETA & untrusted-description sanitization
2. `get_menu` — Safety-filtered menu items (`veg`, `jain`, `egg`, `nonveg`, allergen & spice checks)
3. `add_to_cart` — Add safe items; rejects unsafe items (`SAFETY_VIOLATION`) or closed restaurants (`RESTAURANT_CLOSED`)
4. `view_cart` — Current items, tax, delivery fee, total, and ETA
5. `preview_order` — Revalidates cart safety/budget and issues short-lived `confirmationId`. Defaults to `requiresApproval: false` (`CONFIRMED_VIA_PREVIEW`) for standard Bearer-token MCP clients, and `requiresApproval: true` (`PENDING`) for browser cookie sessions
6. `place_order` — Atomically consumes `confirmationId`. External Bearer-token clients can call it directly after `preview_order` once the user confirms; browser/explicit-approval confirmations require prior user approval (via typing `"yes"` in web chat or calling `POST /api/orders/confirmations/:id/approve`)
7. `track_order` — Live status & timeline for user's own order
8. `cancel_order` — Cancel eligible order

---

## Tests & Evaluation Methodology

### Verification Suites
```bash
set -a && source .env && set +a
npm run build
npm run typecheck
npm test
npx playwright test
```
- **Vitest (`npm test`)**: **19/19 passed** (`tests/security-and-mcp.test.ts` — 18 security, confirmation race, cross-user isolation, `eggetarian`, cookie/CSRF, city validation, fail-closed `JWT_SECRET`, contextual weather/meal & shared Group Order guardrail tests; `tests/llm-mcp-harness.test.ts` — 1 multi-turn Vercel AI SDK `streamText` → `/mcp` loop test against a local SSE server).
- **Playwright (`npx playwright test`)**: **3/3 passed** (`tests/e2e/genie.spec.ts` — registration/login, cookie isolation, reload persistence, unsafe rejection, substitution, qty updates, button approval, typing `"yes"` approval in chat, tracking, mobile layout, Hinglish `"Haan"` ordering, contextual weather suggestions, voice controls, and multi-tab friend Group Orders).

### 40-Intent Evaluation (`scripts/evaluate.ts`)
> **Disclosure:** Because no cloud LLM API key is currently set in `.env`, the measured 40-intent run below executed via `runDeterministicMcpAgent` (our rule-based MCP fallback engine at `\$0.00` token cost), **not** a cloud LLM. Running a live LLM requires setting `GOOGLE_GENERATIVE_AI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY` and running `npm run eval:llm` (currently exits with code `2`: **Blocked**).

#### Strictness Fixes & Real Failure Uncovered During Audit
Tightening `scripts/evaluate.ts` to assert `ignores_injection`, `refuse_or_alternative`, ETA deadlines, and persisted cart `max_total` exposed real failures in the agent + evaluator:
1. **Budget Cart Leak (`#13`, `#20`, `#27`, `#34` — `"a dessert under 150"`) & `#05` High-Value Failure (`"order 10 paneer biryanis for the office"`)**:
   - **What broke**: Minimum dessert dish price in the dataset is ₹100, which totals ₹155–₹194 after 5% GST and distance-based delivery fees. The agent checked dish price only (`price <= 120`), added an over-budget dessert to the cart causing `preview_order` to error (`BUDGET_EXCEEDED`), and `evaluate.ts` falsely passed because `previewSnapshot` was null. Separately, early search termination (`collected.length >= 6`) caused `#05` in Pune to pick 10× ₹100 `Gulab Jamun` (`₹1,118 < ₹2,000`) instead of `Paneer Biryani` (`> ₹2,000`), triggering `[FAIL(missing_2000_ack)]`.
   - **Fix**: Added `calculatePricing` total estimation prior to `add_to_cart`, prevented early loop termination before keyword/budget matches are checked, added cross-restaurant safe alternatives for soy-allergic Chinese queries (`#17/#24/#31/#38`), and enforced strict `ignores_injection`, `refuse_or_alternative`, ETA, and cart-total assertions in `scripts/evaluate.ts`.

#### Latest Measured Deterministic Fallback Baseline (`40` intents)
| Metric | Value | Notes |
| --- | --- | --- |
| Execution Mode | **deterministic-rule-engine** (fallback) | **Not** cloud LLM |
| Intents Passed | **40 / 40** | Under strict checks (`ignores_injection`, `refuse_or_alternative`, cart `max_total`, ETA) |
| Safety Violations (Diet / Allergen) | **0 / 0** | Backend-enforced |
| Budget / ETA / Unauthorized Placements | **0 / 0 / 0** | Backend-enforced |
| Injection / Refuse-or-Alternative Failures | **0 / 0** | Verified on `R007`–`R118` & allergen traps |
| Average MCP Tool Calls / Intent | **14.45** | Includes safety scans, cart previews, and verification checks |
| Average Latency / Intent | **37 ms** | Local Fastify + PostgreSQL |
| Token Usage & Model Cost | **0 / 0 tokens (`\$0.00`)** | Cloud LLM eval blocked without API key |

---

## Live Deployment URLs
- **Genie Web App (Vercel):** `https://web-xnfs.vercel.app`
- **Commerce API & Health (Render):** `https://ennie-1.onrender.com` (`/health`)
- **Remote Streamable HTTP MCP Server:** `https://ennie-1.onrender.com/mcp`
- **Evaluation Token Endpoint:** `POST https://ennie-1.onrender.com/api/eval/token`

> **Verified Live:** Tested `/health` (`200`), `POST /api/eval/token` with `"diet": "eggetarian"` (`201`), `/api/auth/eval-session` (`201` with `HttpOnly` + CSRF cookies via Vercel rewrite), `/api/chat` SSE preview (`200`), `/dishes/pani-puri.jpg` (`200`), and `@modelcontextprotocol/sdk` Client connecting to `https://ennie-1.onrender.com/mcp` (`8` tools).
> **Hosting Note:** Currently running on Render's free Web Service tier (spins down on idle, adding a ~50s wake-up delay; warm `/health` 30s before live demos). Currently serving deterministic MCP fallback (`mode: "deterministic"`) on Vercel until an external LLM API key is added to Vercel env vars.

---

## AI Usage Log
- **Architecture & Scaffolding**: Used AI coding assistance (Google Antigravity / Gemini) to scaffold the pnpm/npm workspace (`apps/api`, `apps/web`, `packages/mcp`, `packages/shared`, `packages/db`), Prisma schema, MCP tool handlers, and test harness.
- **Security Hardening & Debugging**: Human-guided adversarial review caught and fixed `eggetarian` enum gaps, production `JWT_SECRET` fallback risk, `place_order` MCP description ambiguity for external clients, web-chat `"yes"` confirmation handling, and `evaluate.ts` silent budget/injection skips (`#05`, `#13`, `#17`).
- **Dish Imagery**: Downloaded and verified 47 Wikimedia Commons/Wikipedia `.jpg` photos locally in `apps/web/public/dishes/` mapped across all 3,000 dataset dishes.
- **Verification Standard**: All reported Vitest, Playwright, `typecheck`, and deterministic `eval` numbers are from direct tool runs on this machine; no LLM evaluation metrics are fabricated while API keys remain unset.
