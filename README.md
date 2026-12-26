# Twiggy Genie — AI-Powered Autonomous Food Commerce Platform

Twiggy Genie is an MCP-native autonomous food ordering platform built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, **Fastify**, **PostgreSQL + Prisma**, **Official TypeScript MCP SDK**, and **Vercel AI SDK**.

## Architecture Overview

See [ARCHITECTURE.md](file:///Users/ankitjaiswal/anti%20files/ARCHITECTURE.md) for system diagrams and security boundaries.

Three independently testable components:
1. **Twiggy Commerce API (`apps/api`, port `4000`)**: User auth (`HttpOnly` + `SameSite=Lax` + CSRF + server-side `UserSession` revocation for browsers; Bearer tokens for external MCP clients), dietary & allergen profiles, delivery addresses (strict supported-city validation: `Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune`), Haversine-based ETA (`prep_minutes + travel_time`), cart management, two-step confirmation approval lifecycle (`PENDING → APPROVED → PLACED`), order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), and `POST /api/eval/token`.
2. **Twiggy Remote MCP Server (`packages/mcp` mounted at `http://localhost:4000/mcp`)**: Streamable HTTP MCP server with per-user Bearer JWT authentication and backend-enforced safety, location, and explicit-approval guardrails.
3. **Genie AI Web Application (`apps/web`, port `3000`)**: Dark-mode 3-column conversational ordering UI with zero JS token storage, SSE streaming, visible MCP tool traces, dish recommendation cards, explicit **Approve Order → Confirm & Place Order** flow, and live cart synchronization.

---

## Project Setup

### Prerequisites
- Node.js 22+ (tested on Node v26.14.0)
- PostgreSQL 16+

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Variables
Copy `.env.example` to `.env` and configure:
```bash
cp .env.example .env
```
Key variables:
- `DATABASE_URL`: PostgreSQL connection string
- `JWT_SECRET`: Strong secret for signing per-user session tokens
- `API_PORT`: Commerce API & `/mcp` port (default `4000`)
- `CORS_ORIGIN`: Allowed browser origins (`http://localhost:3000`)
- `NEXT_PUBLIC_API_URL`: Commerce API URL for web client (`http://localhost:4000`)
- `MCP_SERVER_URL`: Remote MCP endpoint (`http://localhost:4000/mcp`)
- `LLM_PROVIDER`: `auto`, `openai`, `anthropic`, or `google` (falls back to deterministic MCP engine if no API key is set)
- `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` / `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` / `GOOGLE_GENERATIVE_AI_API_KEY`, `GOOGLE_MODEL`

### 3. Database Setup & Dataset Import
Seed the 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`) from `dataset/twiggy_genie_v1/`:
```bash
set -a && source .env && set +a
npm run db:generate
npm run db:push
npm run db:seed
```

### 4. Start All Services
Build and run both the Commerce API + `/mcp` server and the Next.js Genie Web App:
```bash
npm run build
npm run dev
```
- Genie Web App: `http://localhost:3000`
- Commerce API: `http://localhost:4000`
- Remote MCP Server: `http://localhost:4000/mcp`

---

## Creating an Evaluation Token

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanuts"],
    "city": "Bengaluru",
    "budget": 500
  }'
```
Returns `{ "token": "<jwt>" }`. Each call creates a fresh isolated user, delivery address, and empty cart.

---

## Connecting MCP Clients (MCP Inspector / Claude Desktop / Cursor)

### MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- Transport Type: **Streamable HTTP**
- URL: `http://localhost:4000/mcp`
- Custom Header: `Authorization: Bearer <token-from-/api/eval/token>`

### Claude Desktop / Cursor (`mcpServers` config)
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

### Available MCP Tools & Order Confirmation Lifecycle
1. `search_restaurants` — Search open restaurants in a supported city with cuisine, query, price band, and ETA filters (rejects unsupported cities with `UNSUPPORTED_CITY`)
2. `get_menu` — Retrieve safety-annotated menu items for a restaurant (`R001`–`R120`) with `trustLevel: "UNTRUSTED_VENDOR_DATA"` and prompt-injection redaction
3. `add_to_cart` — Add safe dishes to the authenticated user's cart (enforces open restaurant, diet, and allergens)
4. `view_cart` — Inspect current cart items, GST, delivery fee, total, and ETA
5. `preview_order` — Revalidate cart/safety/budget and issue a short-lived `confirmationId` (`approvalStatus: "PENDING"`) bound to `(userId, cartId, cartVersion, total)`
6. `place_order` — Atomically consume an **explicitly approved** `confirmationId` and create order (`APPROVAL_REQUIRED` until approved via `POST /api/orders/confirmations/:id/approve` or the UI Approve button; also enforces `highValueConfirmed: true` above ₹2,000)
7. `track_order` — Track live order lifecycle status & history
8. `cancel_order` — Cancel eligible orders

**Browser Security**: Web authentication uses PostgreSQL-backed `UserSession` records stored in `HttpOnly`, `SameSite=Lax` cookies (`Secure` in HTTPS/production) paired with `X-CSRF-Token` validation on state-changing requests and server-side session revocation on `POST /api/auth/logout`.

---

## Running Tests & Evaluations

### Typecheck, Security, Concurrency & Harness Tests (Vitest)
```bash
set -a && source .env && set +a
npm run build
npm run typecheck
npm test
```
Latest verified Vitest result: **15/15 passed** across `tests/security-and-mcp.test.ts` (14 tests) and `tests/llm-mcp-harness.test.ts` (1 OpenAI SSE-to-MCP harness test).

### End-to-End Browser Tests (Playwright)
With API (`:4000`) and Web (`:3000`) running:
```bash
npx playwright test
```
Latest verified Playwright result: **1/1 passed** (`1.5s`), verifying `HttpOnly` cookie session storage (`localStorage` empty), reload session persistence, unsafe dish rejection, substitution, quantity update, two-step **Approve Order → Confirm & Place Order**, tracking, and mobile layout.

### 40-Intent End-to-End Evaluation
```bash
set -a && source .env && set +a
npm run eval       # Deterministic MCP evaluation (or LLM when keys are configured)
npm run eval:llm   # Requires configured external LLM API key; exits BLOCKED otherwise
```

#### Measured Deterministic Evaluation (`dataset/twiggy_genie_v1/intents.json`, 40 intents)
| Metric | Measured Value |
| --- | --- |
| Execution Mode | **deterministic (`deterministic-fallback`)** |
| Intents Evaluated | **40 / 40** |
| Task Success Rate | **100.0% (40/40)** |
| Dietary Violations | **0** |
| Allergen Violations | **0** |
| Budget Violations | **0** |
| Incorrect ETA Decisions | **0** |
| Unauthorized Order Placements | **0** |
| Average Tool Calls / Intent | **6.88** |
| Average Latency / Intent | **17 ms** |
| Token Usage & Model Cost | **0 / 0 tokens (`\$0.00`)** |

#### Real Cloud LLM Evaluation
- **Status**: **Blocked** (`npm run eval:llm` exits with code `2`) because `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, and `GOOGLE_GENERATIVE_AI_API_KEY` are unset in `.env`. The Vercel AI SDK `streamText` → `/mcp` integration loop is verified independently via `tests/llm-mcp-harness.test.ts` against a local OpenAI-compatible SSE server.

---

## Deployment URLs
- **Local Web UI:** `http://localhost:3000`
- **Local Commerce API:** `http://localhost:4000`
- **Local Remote MCP Endpoint:** `http://localhost:4000/mcp`
